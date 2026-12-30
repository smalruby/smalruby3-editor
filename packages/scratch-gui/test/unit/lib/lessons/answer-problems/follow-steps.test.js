// 「1 行ずつ見る」の動き（A4）。
import {
    changedNames,
    isCutOff,
    nextStepAtLine,
    startOfRow,
} from '../../../../../src/lib/lessons/answer-problems/follow-steps';
import { lines } from '../../../../../src/lib/lessons/answer-problems/lines';
import { runProgram } from '../../../../../src/lib/lessons/answer-problems/run-program';
import '../../../../helpers/performance-marks';

const SOURCE = lines(
    'Kazu = [0, 0]',
    'i を 0 から 1 まで 1 ずつ増やしながら繰り返す:',
    '    Kazu[i] = 5',
    '表示する(i)',
);
let record;
beforeAll(async () => {
    record = await runProgram(SOURCE, { probe: { line: 3, cols: ['i'] } });
});

test('changedNames: what the line before changed, also inside an array', () => {
    expect(changedNames(record.steps, 0)).toEqual([]);
    expect(changedNames(record.steps, 1)).toEqual(['Kazu']);
    expect(changedNames(record.steps, 2)).toEqual(['i']);
    expect(changedNames(record.steps, 3)).toEqual(['Kazu']);
});

test('nextStepAtLine: goes to the next time the line runs, and is null when it does not run any more', () => {
    const first = nextStepAtLine(record.steps, 0, 3);
    expect(record.steps[first].line).toBe(3);
    const second = nextStepAtLine(record.steps, first, 3);
    expect(second).toBeGreaterThan(first);
    expect(nextStepAtLine(record.steps, second, 3)).toBeNull();
    expect(nextStepAtLine(record.steps, 0, 99)).toBeNull();
});

test('isCutOff: only the lines of the loop which does not end go on after the record', async () => {
    const endless = await runProgram(
        lines(
            'a = 0',
            'a < 1 の間繰り返す:',
            '    もし a == 0 ならば:',
            '        b = 1',
            '    そうでなければ:',
            '        b = 2',
            '表示する(a)',
        ),
    );
    expect([1, 2, 3, 4, 6, 7].filter((line) => isCutOff(endless, line))).toEqual([2, 3, 4]);
    const stopped = await runProgram(lines('a = 0', 'b = 1 / a'));
    expect([1, 2].filter((line) => isCutOff(stopped, line))).toEqual([]);
    expect([1, 2, 3, 4].filter((line) => isCutOff(record, line))).toEqual([]);
});

test('startOfRow: the first row starts at the start, the others where the row before ended', () => {
    expect(startOfRow(record, 0)).toBe(0);
    expect(startOfRow(record, 1)).toBe(record.rowSteps[0]);
    expect(record.steps[startOfRow(record, 1)].vars).toEqual({ Kazu: [5, 0], i: 0 });
});
