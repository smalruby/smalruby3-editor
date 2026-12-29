// 「1 行ずつ見る」の動き（A4）。
import {
    changedNames,
    nextStepAtLine,
    startOfRow,
} from '../../../../../src/lib/lessons/answer-problems/follow-steps';
import { lines } from '../../../../../src/lib/lessons/answer-problems/lines';
import { traceProgram } from '../../../../../src/lib/lessons/answer-problems/trace-program';

const SOURCE = lines(
    'Kazu = [0, 0]',
    'i を 0 から 1 まで 1 ずつ増やしながら繰り返す:',
    '    Kazu[i] = 5',
    '表示する(i)',
);
const trace = traceProgram(SOURCE, { probe: { line: 3, cols: ['i'] } });

test('changedNames: what the line before changed, also inside an array', () => {
    expect(changedNames(trace.steps, 0)).toEqual([]);
    expect(changedNames(trace.steps, 1)).toEqual(['Kazu']);
    expect(changedNames(trace.steps, 2)).toEqual(['i']);
    expect(changedNames(trace.steps, 3)).toEqual(['Kazu']);
});

test('nextStepAtLine: goes to the next time the line runs, and is null when it does not run any more', () => {
    const first = nextStepAtLine(trace.steps, 0, 3);
    expect(trace.steps[first].line).toBe(3);
    const second = nextStepAtLine(trace.steps, first, 3);
    expect(second).toBeGreaterThan(first);
    expect(nextStepAtLine(trace.steps, second, 3)).toBeNull();
    expect(nextStepAtLine(trace.steps, 0, 99)).toBeNull();
});

test('startOfRow: the first row starts at the start, the others where the row before ended', () => {
    expect(startOfRow(trace, 0)).toBe(0);
    expect(startOfRow(trace, 1)).toBe(trace.rowSteps[0]);
    expect(trace.steps[startOfRow(trace, 1)].vars).toEqual({ Kazu: [5, 0], i: 0 });
});
