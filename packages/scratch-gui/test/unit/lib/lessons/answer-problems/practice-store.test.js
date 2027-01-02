// 通し練習の、ブラウザに残すもの（点・途中の答え・結果）。2 つのタブ・消したあと・こわれた記録・残せないブラウザも見る。
import { FULL_PRACTICE } from '../../../../../src/lib/lessons/answer-problems/full-practice';
import {
    LESSON_PRACTICE_STORAGE_KEY,
    canKeepPractice,
    clearPracticeRecords,
    dropAttempt,
    finishAttempt,
    keepAttempt,
    keptAttempt,
    loadAttempt,
    shelveAttempt,
} from '../../../../../src/lib/lessons/answer-problems/practice-store';

const [ROUND1, , ROUND3] = FULL_PRACTICE.lessons;
const [TABLE, BLANK] = ROUND1.steps.map(({ id }) => id);
const T = (minute) => `2027-01-02T10:${String(minute).padStart(2, '0')}:00.000Z`;
const attempt = (more = {}) => ({
    lessonId: ROUND1.id,
    mode: 'timed',
    at: BLANK,
    answers: { [TABLE]: { values: { キ: '5' }, answered: false } },
    ms: 61000,
    startedAt: T(0),
    ...more,
});
const resultOf = (total) => ({
    total,
    max: 25,
    parts: ROUND1.steps.map((_, i) => ({ number: i + 1, points: 0, max: 7, similar: null, wrong: [] })),
});
const finished = (total, more = {}) =>
    attempt({ mode: 'result', result: resultOf(total), finishedAt: T(10), ...more });
const stored = () => JSON.parse(window.localStorage.getItem(LESSON_PRACTICE_STORAGE_KEY));
const edit = (change) => {
    const store = stored();
    change(store.current);
    window.localStorage.setItem(LESSON_PRACTICE_STORAGE_KEY, JSON.stringify(store));
};

beforeEach(() => {
    window.localStorage.clear();
    clearPracticeRecords(T(0));
});
afterEach(() => jest.restoreAllMocks());

test('the attempt comes back with the question, the answers and the time', () => {
    expect(keepAttempt(attempt())).toBe(true);
    expect(loadAttempt(ROUND1)).toMatchObject(attempt());
    expect(loadAttempt(ROUND3)).toBeNull();
    expect(keptAttempt()).toEqual({ lessonId: ROUND1.id, at: BLANK, isOpen: true });
});

test('a shelved attempt stays, but is not open; a dropped one is gone', () => {
    keepAttempt(attempt());
    shelveAttempt();
    expect(keptAttempt()).toMatchObject({ isOpen: false });
    expect(loadAttempt(ROUND1)).not.toBeNull();
    dropAttempt('another attempt');
    expect(loadAttempt(ROUND1)).not.toBeNull();
    dropAttempt(T(0));
    expect(loadAttempt(ROUND1)).toBeNull();
    expect(keptAttempt()).toBeNull();
});

test.each([
    ['the problem has changed', (current) => (current.form = 'x')],
    ['the time is broken', (current) => (current.ms = -1)],
    ['the question is unknown', (current) => (current.at = 'nothing')],
    ['the answers are broken', (current) => (current.answers = { [TABLE]: { values: { キ: 5 } } })],
    ['the answers are of another question', (current) => (current.answers = { x: { values: {} } })],
    ['the form is unknown', (current) => (current.mode = 'open')],
    ['the result is missing', (current) => (current.mode = 'result')],
])('a record is thrown away when %s', (_, change) => {
    keepAttempt(attempt());
    edit(change);
    expect(loadAttempt(ROUND1)).toBeNull();
    expect(keptAttempt()).toBeNull();
});

test('a result is thrown away when the lesson of the same form is unknown', () => {
    finishAttempt(finished(3));
    expect(loadAttempt(ROUND1)).not.toBeNull();
    edit((current) => (current.result.parts[0].similar = 'nothing'));
    expect(loadAttempt(ROUND1)).toBeNull();
});

test.each(['{', 'null', '[]', '{"version":9}', '{"version":1,"scores":[],"current":3}'])(
    'broken contents (%s) are no record, and a new attempt can be kept',
    (text) => {
        window.localStorage.setItem(LESSON_PRACTICE_STORAGE_KEY, text);
        expect(loadAttempt(ROUND1)).toBeNull();
        expect(keepAttempt(attempt())).toBe(true);
        expect(loadAttempt(ROUND1)).not.toBeNull();
    },
);

test('only the first score of a round is kept, also when it is 0', () => {
    expect(finishAttempt(finished(0))).toEqual({
        isKept: true,
        scores: { [ROUND1.id]: { total: 0, max: 25, finishedAt: T(10) } },
    });
    const again = finished(24, { startedAt: T(11), finishedAt: T(20) });
    expect(finishAttempt(again).scores[ROUND1.id].total).toBe(0);
    expect(loadAttempt(ROUND1).result.total).toBe(24);
});

test('a browser which keeps nothing goes on in memory, and tells it', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError');
    });
    expect(canKeepPractice()).toBe(false);
    expect(keepAttempt(attempt())).toBe(false);
    expect(finishAttempt(finished(3))).toMatchObject({ isKept: false, scores: { [ROUND1.id]: { total: 3 } } });
    expect(finishAttempt(finished(9)).scores[ROUND1.id].total).toBe(3);
});

test('reading or removing which throws does not stop anything', () => {
    ['getItem', 'setItem', 'removeItem'].forEach((name) =>
        jest.spyOn(Storage.prototype, name).mockImplementation(() => {
            throw new Error('SecurityError');
        }),
    );
    expect(canKeepPractice()).toBe(false);
    expect(loadAttempt(ROUND1)).toBeNull();
    shelveAttempt();
    dropAttempt(T(0));
    clearPracticeRecords(T(1));
    expect(finishAttempt(finished(3)).isKept).toBe(false);
});

test('the check whether it can be kept leaves nothing behind', () => {
    expect(canKeepPractice()).toBe(true);
    expect(window.localStorage).toHaveLength(0);
});

test('a tab which was left open does not write back after the records were cleared', () => {
    keepAttempt(attempt());
    window.localStorage.setItem(
        LESSON_PRACTICE_STORAGE_KEY,
        JSON.stringify({ version: 1, createdAt: T(5), scores: {}, current: null }),
    );
    expect(keepAttempt(attempt())).toBe(false);
    expect(finishAttempt(finished(20)).isKept).toBe(false);
    expect(stored()).toMatchObject({ scores: {}, current: null });
    expect(keepAttempt(attempt({ startedAt: T(6) }))).toBe(true);
});

test('nothing is written back after everything was reset (the key is gone)', () => {
    keepAttempt(attempt());
    window.localStorage.clear();
    expect(keepAttempt(attempt())).toBe(false);
    expect(finishAttempt(finished(20)).isKept).toBe(false);
    expect(window.localStorage.getItem(LESSON_PRACTICE_STORAGE_KEY)).toBeNull();
    // 前に開いた記録も、同じ
    window.localStorage.clear();
    expect(keepAttempt(attempt({ startedAt: T(6) }))).toBe(true);
});

test('clearing removes the scores, the attempt, and what is in memory', () => {
    finishAttempt(finished(20));
    clearPracticeRecords(T(30));
    expect(stored()).toMatchObject({ createdAt: T(30), scores: {}, current: null });
});

test('two tabs: the attempt written later stays, the score finished first stays', () => {
    keepAttempt(attempt());
    keepAttempt(attempt({ lessonId: ROUND3.id, at: ROUND3.steps[0].id, answers: {}, startedAt: T(1) }));
    expect(loadAttempt(ROUND1)).toBeNull();
    expect(loadAttempt(ROUND3)).not.toBeNull();
    finishAttempt(finished(5));
    expect(finishAttempt(finished(25, { startedAt: T(1) })).scores[ROUND1.id].total).toBe(5);
});
