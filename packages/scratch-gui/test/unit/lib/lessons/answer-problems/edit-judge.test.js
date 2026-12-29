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
        expect(judge('A = [1, 2]\n表示する(3)')).toMatchObject({ ok: false, reason: 'other-numbers' });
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
