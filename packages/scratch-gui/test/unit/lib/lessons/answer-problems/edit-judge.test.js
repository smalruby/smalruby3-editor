// 書きかえの判定。
import {
    compareOutput,
    judgeEdit,
    judgeEditByTrace,
    planEdit,
    replaceNumbers,
} from '../../../../../src/lib/lessons/answer-problems/edit-judge';

const step = {
    id: 'sum',
    kind: 'edit',
    src: 'A = [1, 2]\n表示する(A[1])',
    answer: 'A = [1, 2]\n表示する(A[1] + A[2])',
    alt: [['[1, 2]', '[5, 6]']],
};
const course = { id: 'c', settings: { indexBase: 1 }, lessons: [{ id: 'l', steps: [step] }] };
const judge = (program) => judgeEditByTrace(course, step, program);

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
});

describe('judgeEdit', () => {
    test('right when it shows the goal also with the other numbers', () => {
        expect(judge('A = [1, 2]\n表示する(A[2] + A[1])')).toEqual({
            ok: true,
            reason: null,
            error: null,
            missingLine: null,
            counterexample: null,
            rows: [{ now: '3', goal: '3', same: true }],
        });
    });

    test('another output', () => {
        expect(judge(step.src)).toMatchObject({
            ok: false,
            reason: 'output',
            rows: [{ now: '1', goal: '3', same: false }],
        });
    });

    test('a program that stops: the error with its line, and what it showed before', () => {
        expect(judge('A = [1, 2]\n表示する(3)\n表示する(A[3])')).toMatchObject({
            ok: false,
            reason: 'error',
            error: { line: 3 },
            rows: [{ now: '3', same: true }],
        });
    });

    test('the goal, but not with the other numbers', () => {
        expect(judge('A = [1, 2]\n表示する(3)')).toMatchObject({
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
        const exampleOf = (program) => judgeEditByTrace(course, twoLines, program).counterexample;

        test('goes past those which hold, and gives only the first line which differs', () => {
            expect(exampleOf('A = [1, 2]\n表示する(1)\n表示する(A[2])')).toEqual({
                change: 'A = [4, 9]',
                places: 1,
                error: null,
                row: { line: 1, now: '1', goal: '4' },
            });
            expect(exampleOf('A = [1, 2]\n表示する(A[1])\n表示する(2)').row).toEqual({
                line: 2,
                now: '2',
                goal: '3',
            });
        });

        test('a line which is not there, and one too many', () => {
            const upTo = (n) => `A = [1, 2]\n表示する(A[1])\nもし A[2] ${n} ならば:\n    表示する(A[2])`;
            expect(exampleOf(upTo('< 3')).row).toEqual({ line: 2, now: null, goal: '3' });
            const more = 'A = [1, 2]\n表示する(A[1])\n表示する(A[2])\nもし A[2] > 2 ならば:\n    表示する(0)';
            expect(exampleOf(more).row).toEqual({ line: 3, now: '0', goal: null });
        });

        test('a program which stops: the error, not the lines', () => {
            const program = 'A = [1, 2]\n表示する(A[1])\nx = A[A[2]]\n表示する(A[2])';
            expect(exampleOf(program)).toMatchObject({ change: 'A = [1, 3]', error: { line: 3 }, row: null });
        });

        test.each([
            ['as the student wrote it', '  A=[ 1,2 ] # 1, 2', 'A=[1, 3]'],
            ['not in a comment above', '# A = [1, 2] を使う\nA = [1, 2]', 'A = [1, 3]'],
            ['only the numbers, when they are left in a comment', 'A = [0] # [1, 2]', '[1, 3]'],
        ])('the place which was changed: %s', (_name, rows, change) => {
            expect(planEdit(course, twoLines, rows).runs[1].change).toBe(change);
        });

        test.each([
            ['A = [1, 2]\nB = [1, 2]', 2],
            ['A = [1, 2] # [1, 2]\n# [1, 2]', 1],
            ['もし A == [1, 2] かつ B == [1, 2] ならば:', 2],
        ])('how many places were changed, without the comments: %s', (rows, places) => {
            expect(planEdit(course, twoLines, rows).runs[1].places).toBe(places);
        });
    });

    test('the goal, but the line of the numbers is gone', () => {
        expect(judge('表示する(3)')).toMatchObject({ ok: false, reason: 'missing-line', missingLine: 'A = [1, 2]' });
    });

    test('the output first, when both the output and the line are wrong', () => {
        expect(judge('表示する(4)')).toMatchObject({ ok: false, reason: 'output' });
    });

    test('the promises stay when the program written has lost them', () => {
        expect(planEdit(course, step, step.answer).runs[0].source).toBe(
            `# すべての配列の添字は 1 から始まる。\n${step.answer}`,
        );
    });

    test('takes the results of another way to run (the VM)', () => {
        const plan = planEdit(course, step, step.answer);
        expect(plan.runs.map((run) => run.goal)).toEqual([['3'], ['11']]);
        expect(judgeEdit(plan, [{ out: ['3'] }, { out: ['11'] }]).ok).toBe(true);
        expect(judgeEdit(plan, [{ out: ['3'] }, { out: ['3'] }]).reason).toBe('other-numbers');
    });
});
