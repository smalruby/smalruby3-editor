// 書いたプログラムを、別に作った本物の VM で動かす。
import { ARRAY_INDEX } from '../../../../../src/lib/lessons/answer-problems/array-index';
import { planEdit, judgeEdit } from '../../../../../src/lib/lessons/answer-problems/edit-judge';
import { lines } from '../../../../../src/lib/lessons/answer-problems/lines';
import { findStep, sourceOf } from '../../../../../src/lib/lessons/answer-problems/problem-program';
import { runEditPlan, runOnVm, runProgram } from '../../../../../src/lib/lessons/answer-problems/run-program';

if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

test('shows what the VM shows', async () => {
    const source = lines('i を 1 から 3 まで 1 ずつ増やしながら繰り返す:', '    表示する("a", i * 1.5)');
    expect(await runOnVm(source)).toEqual({ out: ['a1.5', 'a3', 'a4.5'], error: null });
    expect(await runProgram(source)).toMatchObject({ out: ['a1.5', 'a3', 'a4.5'], error: null });
});

test('the VM really runs it: a program only the VM can follow is run too', async () => {
    const { out, error, trace } = await runProgram('a = 絶対値(0 - 3)\n表示する(a)');
    expect(trace.error).toMatchObject({ kind: 'unsupported' });
    expect({ out, error }).toEqual({ out: ['3'], error: null });
});

test('stops at the line of the mistake, where the VM would go on', async () => {
    const step = findStep(ARRAY_INDEX, 'array-index-l2-edit');
    const { out, error } = await runProgram(sourceOf(ARRAY_INDEX, step.src));
    expect(out).toEqual([]);
    expect(error).toMatchObject({ kind: 'runtime', line: 4 });
});

test('a mistype and a program without an end are told', async () => {
    expect((await runProgram('a = 1\nもし a > ならば:')).error).toMatchObject({ kind: 'syntax', line: 2 });
    expect((await runProgram('1 == 1 の間繰り返す:\n    a = 1')).error).toMatchObject({ kind: 'endless' });
    // 実行器では追えない書き方が、VM で終わらないとき
    const forever = 'a = 絶対値(1)\na == 1 の間繰り返す:\n    b = 1';
    expect((await runOnVm(forever, { timeLimit: 100 })).error).toMatchObject({ kind: 'endless', line: null });
});

test('a program which waits for an answer is told at once: there is no place to type it', async () => {
    const startedAt = Date.now();
    for (const input of ['【外部からの入力】', '【整数を入力】']) {
        const { error } = await runProgram(`a = 1\nx = ${input}\n表示する(x)`);
        expect(error).toMatchObject({ kind: 'unsupported', line: null });
        expect(error.message).toContain('入力');
    }
    expect(Date.now() - startedAt).toBeLessThan(4000);
});

describe('the programs of a plan', () => {
    const step = findStep(ARRAY_INDEX, 'array-index-l1-edit');
    const count = async (program) => {
        const run = jest.fn(runProgram);
        const plan = planEdit(ARRAY_INDEX, step, program);
        const results = await runEditPlan(plan, run);
        return [judgeEdit(plan, results).reason, run.mock.calls.length];
    };

    test('all are run only while they are right', async () => {
        expect(await count(step.answer)).toEqual([null, 1 + step.alt.length]);
        expect(await count(step.src)).toEqual(['output', 1]);
        expect(await count('表示する("4日めの27度")')).toEqual(['missing-line', 1]);
        expect(await count(step.src.replace('> Kion[ichiban]', '== 27'))).toEqual(['other-numbers', 2]);
    });
});
