// 表と回数の答え合わせ（A2・A3・A6）。正解の値は、結果のどこにも入れない。
import { ARRAY_INDEX } from '../../../../../src/lib/lessons/answer-problems/array-index';
import {
    ANSWER_RESULTS,
    countFields,
    judgeFields,
    tableFields,
} from '../../../../../src/lib/lessons/answer-problems/judge-answers';
import { NESTED_LOOPS } from '../../../../../src/lib/lessons/answer-problems/nested-loops';
import { countAnswers, tableOf } from '../../../../../src/lib/lessons/answer-problems/problem-program';
import { TIME_MODEL } from '../../../../../src/lib/lessons/answer-problems/time-model';
import { TRACE_TABLE } from '../../../../../src/lib/lessons/answer-problems/trace-table';
import '../../../../helpers/performance-marks';

const COURSES = [TRACE_TABLE, ARRAY_INDEX, NESTED_LOOPS, TIME_MODEL];
const TABLES = COURSES.flatMap((course) =>
    course.lessons.flatMap((l) => l.steps.filter((s) => s.kind === 'table').map((step) => [step.id, course, step])),
);
const rightValues = (fields) => Object.fromEntries(fields.map((f) => [f.key, String(f.expected)]));

describe.each(TABLES)('%s', (id, course, step) => {
    let fields;
    beforeAll(async () => {
        fields = tableFields(await tableOf(course, step));
    });

    test('the right values are all right', () => {
        expect(judgeFields(fields, rightValues(fields))).toEqual({ kind: ANSWER_RESULTS.RIGHT });
    });

    test('a wrong value is found at its own place, whichever field it is', () => {
        fields.forEach((field) => {
            const wrong = { ...rightValues(fields), [field.key]: String(field.expected + 100) };
            expect(judgeFields(fields, wrong)).toEqual({ kind: ANSWER_RESULTS.WRONG, keys: [field.key] });
        });
    });

    test('with two wrong values, the one above (then on the left) is the first difference', () => {
        fields.forEach((upper, i) =>
            fields.slice(i + 1).forEach((lower) => {
                const wrong = { ...rightValues(fields), [upper.key]: '9999', [lower.key]: '9999' };
                expect(judgeFields(fields, wrong).keys).toEqual([upper.key, lower.key]);
            }),
        );
    });

    test('with every field wrong, only the first one from the top is the first difference', () => {
        const all = Object.fromEntries(fields.map((f) => [f.key, '9999']));
        expect(judgeFields(fields, all).keys[0]).toBe(fields[0].key);
    });
});

describe('judgeFields', () => {
    const fields = [
        { key: '0', expected: 5 },
        { key: '1', expected: 3 },
        { key: '2', expected: 'カレー' },
    ];

    test('an empty field comes first, even after a wrong one', () => {
        expect(judgeFields(fields, { 0: '9', 1: '　', 2: 'カレー' })).toEqual({ kind: 'empty', keys: ['1'] });
        expect(judgeFields(fields, {})).toEqual({ kind: 'empty', keys: ['0', '1', '2'] });
    });

    test('a value that is not a number is told only where a number is asked', () => {
        expect(judgeFields(fields, { 0: '5', 1: 'abc', 2: 'うどん' })).toEqual({ kind: 'notNumber', keys: ['1'] });
        expect(judgeFields(fields, { 0: '5', 1: '3', 2: 'うどん' })).toEqual({ kind: 'wrong', keys: ['2'] });
    });

    test('every wrong field is listed, without the right value', () => {
        const result = judgeFields(fields, { 0: '9', 1: '9', 2: 'カレー' });
        expect(result).toEqual({ kind: 'wrong', keys: ['0', '1'] });
    });
});

test('countFields has one field per question', async () => {
    const step = TRACE_TABLE.lessons[2].steps[1];
    expect(countFields(await countAnswers(TRACE_TABLE, step))).toEqual([
        { key: '0', expected: 2 },
        { key: '1', expected: 8 },
    ]);
});

test.each(
    COURSES.flatMap((course) =>
        course.lessons.flatMap((l) =>
            l.steps.filter((s) => s.kind === 'count').map((step) => [step.id, course, step]),
        ),
    ),
)('%s: only the wrong questions are told, without the right number (A6)', async (_id, course, step) => {
    const fields = countFields(await countAnswers(course, step));
    const right = rightValues(fields);
    expect(judgeFields(fields, { ...right, 0: '99' })).toEqual({ kind: ANSWER_RESULTS.WRONG, keys: ['0'] });
    expect(judgeFields(fields, { ...right, 1: '99' })).toEqual({ kind: ANSWER_RESULTS.WRONG, keys: ['1'] });
    expect(judgeFields(fields, { 0: '99', 1: '99' })).toEqual({ kind: ANSWER_RESULTS.WRONG, keys: ['0', '1'] });
    expect(judgeFields(fields, right)).toEqual({ kind: ANSWER_RESULTS.RIGHT });
});
