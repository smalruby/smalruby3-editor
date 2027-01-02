// 通し練習（時間を計って解く）の計算: 時間・答えていない所・点。画面を使わずに確かめる。
import { FULL_PRACTICE } from '../../../../../src/lib/lessons/answer-problems/full-practice';
import {
    compareScores,
    emptyParts,
    gradePractice,
    isOverTime,
    minutesOf,
    practiceLessonOf,
    timePassed,
} from '../../../../../src/lib/lessons/answer-problems/practice';

const MINUTE = 60 * 1000;
const [LESSON] = FULL_PRACTICE.lessons;
const [TABLE, BLANK, EXTEND] = LESSON.steps;

// 正しい答え（第 1 回）。欄の形は、画面が使う answer-kinds.jsx の model と同じ
const field = (key, expected, label = key) => ({ key, label, expected });
const FIELDS = {
    [TABLE.id]: [
        field('1-3', 8, 'ア'),
        field('2-2', 2, 'イ'),
        field('2-3', 2, 'ウ'),
        field('3-3', 8, 'エ'),
        field('4-2', 3, 'オ'),
        field('4-3', 3, 'カ'),
        field('キ', 5),
    ],
    [BLANK.id]: Object.entries(BLANK.key).map(([key, expected]) => field(key, expected)),
    [EXTEND.id]: [
        ...Object.entries(EXTEND.key).map(([key, expected]) => field(key, expected)),
        field('セ', 10),
        field('ソ', EXTEND.questions[1].answer),
    ],
};
const rightAnswers = () =>
    Object.fromEntries(
        Object.entries(FIELDS).map(([id, fields]) => [
            id,
            { values: Object.fromEntries(fields.map(({ key, expected }) => [key, String(expected)])) },
        ]),
    );

describe('the time', () => {
    test('is told in whole minutes, rounded down', () => {
        expect([0, MINUTE - 1, MINUTE, 6 * MINUTE + 59999].map(minutesOf)).toEqual([0, 0, 1, 6]);
    });
    test('is over from the 16th minute, not at 15 minutes', () => {
        expect([15 * MINUTE, 16 * MINUTE - 1, 16 * MINUTE].map((ms) => isOverTime(ms, 15))).toEqual([
            false,
            false,
            true,
        ]);
    });
    test('counts a page in the background (told about once a minute), not a sleep nor a clock set back', () => {
        expect([5000, 61 * 1000, 10 * MINUTE, -5000].map((gap) => timePassed(1000000, 1000000 + gap))).toEqual([
            5000,
            61 * 1000,
            0,
            0,
        ]);
    });
});

test('only the lessons of a course with the practice are practised', () => {
    expect(practiceLessonOf(FULL_PRACTICE, EXTEND.id)).toBe(LESSON);
    expect(practiceLessonOf({ ...FULL_PRACTICE, practice: null }, EXTEND.id)).toBeNull();
});

describe('the fields without an answer', () => {
    test('are told for each question, and a carried blank only for the question it is from', () => {
        expect(emptyParts(LESSON, {}, FIELDS).map(({ number, labels }) => [number, labels.join('')])).toEqual([
            [1, 'アイウエオカキ'],
            [2, 'クケコ'],
            [3, 'サシスセソ'],
        ]);
    });
    test('a field made empty again counts, a question with every answer is left out', () => {
        const answers = rightAnswers();
        answers[BLANK.id].values.ケ = '';
        expect(emptyParts(LESSON, answers, FIELDS)).toEqual([{ number: 2, labels: ['ケ'] }]);
        expect(emptyParts(LESSON, rightAnswers(), FIELDS)).toEqual([]);
    });
});

describe('the points', () => {
    test('every answer right: 25 points and nothing wrong', () => {
        const { total, max, parts } = gradePractice(LESSON, rightAnswers(), FIELDS);
        expect({ total, max }).toEqual({ total: 25, max: 25 });
        expect(parts.map(({ number, points, max: most, wrong }) => [number, points, most, wrong])).toEqual([
            [1, 7, 7, []],
            [2, 9, 9, []],
            [3, 9, 9, []],
        ]);
    });
    test('nothing written: 0 points, and every field is told once', () => {
        const { total, parts } = gradePractice(LESSON, {}, FIELDS);
        expect(total).toBe(0);
        expect(parts.map(({ wrong }) => wrong.map(({ label }) => label).join(''))).toEqual([
            'アイウエオカキ',
            'クケコ',
            'サシスセソ',
        ]);
        expect(parts[0].wrong[0]).toEqual({ label: 'ア', own: '', expected: '8' });
    });
    test('a wrong blank which the third question carries loses its points once, in the second', () => {
        const answers = rightAnswers();
        answers[BLANK.id].values.ク = 'notta > teiin';
        // 問 3 の答えに、引き継いだ空欄の古い値が残っていても数えない
        answers[EXTEND.id].values.ク = 'notta > teiin';
        const { total, parts } = gradePractice(LESSON, answers, FIELDS);
        expect(total).toBe(22);
        expect(parts.map(({ wrong }) => wrong.length)).toEqual([0, 1, 0]);
        expect(parts[1]).toMatchObject({
            points: 6,
            similar: 'array-index-l1',
            wrong: [{ label: 'ク', own: 'notta > teiin', expected: BLANK.key.ク }],
        });
    });
});

describe('compareScores (第 1 回とくらべる)', () => {
    const [first, second, third] = FULL_PRACTICE.lessons;
    const score = (total) => ({ total, max: 25, finishedAt: '2027-01-02T10:00:00.000Z' });
    const compare = (lesson, scores) => compareScores(FULL_PRACTICE, lesson, scores);

    test.each([
        [21, 24, 3],
        [0, 1, 1],
        [24, 24, 0],
        [24, 22, 0],
    ])('from %i to %i points: %i more', (from, to, gained) => {
        expect(compare(third, { [first.id]: score(from), [third.id]: score(to) })).toEqual({
            gained,
            rounds: [
                { number: 1, ...score(from) },
                { number: 3, ...score(to) },
            ],
        });
    });

    test('only the third round is compared, and only when the first one was done with the time', () => {
        const all = { [first.id]: score(1), [second.id]: score(2), [third.id]: score(3) };
        expect(compare(first, all)).toBeNull();
        expect(compare(second, all)).toBeNull();
        expect(compare(third, { [third.id]: score(3) })).toBeNull();
    });
});
