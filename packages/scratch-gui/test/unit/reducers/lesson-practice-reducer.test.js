// 通し練習の途中の状態。レッスンを開く・閉じる action も見る。
import { clearPracticeRecords, keptAttempt } from '../../../src/lib/lessons/answer-problems/practice-store';
import { setAnswer } from '../../../src/reducers/answer-problem';
import { cancelStartChallenge, clearProgress, closeLesson, openChallenge } from '../../../src/reducers/lesson-mode';
import reducer, {
    PRACTICE_MODES,
    addPracticeTime,
    answerPractice,
    choosePractice,
    finishPractice,
    markPracticeTold,
} from '../../../src/reducers/lesson-practice';

const { CHOOSE, TIMED, OPEN, RESULT, REVIEW } = PRACTICE_MODES;
const TABLE = 'full-practice-l1-table';
const BLANK = 'full-practice-l1-blank';
const EXTEND = 'full-practice-l1-extend';
const run = (...actions) => actions.reduce(reducer, undefined);
const timed = [openChallenge(TABLE), choosePractice(TIMED)];
const result = { total: 1, max: 25, parts: [1, 2, 3].map((number) => ({ number, points: 0, max: 7, wrong: [] })) };
const written = answerPractice(setAnswer(TABLE, 'キ', '5'));
const finished = [...timed, written, addPracticeTime(61000), openChallenge(EXTEND), finishPractice(result)];
// ページを開き直す
const reopen = (...actions) => run(...actions);

beforeEach(() => {
    window.localStorage.clear();
    clearPracticeRecords('');
});

test.each([TABLE, BLANK, EXTEND])('opening %s asks how to solve', (id) => {
    expect(run(openChallenge(id))).toMatchObject({ lessonId: 'full-practice-l1', mode: CHOOSE, at: id, ms: 0 });
});

test('there is nothing for the other courses', () => {
    expect(run(openChallenge('trace-table-l1-table'))).toBeNull();
    expect(run(...timed, openChallenge('trace-table-l1-table'))).toBeNull();
});

test('timed: the other questions of the lesson go on with the time and the answers', () => {
    const state = run(
        ...timed,
        answerPractice(setAnswer(TABLE, 'キ', '5')),
        addPracticeTime(61000),
        openChallenge(EXTEND),
        addPracticeTime(1000),
        openChallenge(TABLE),
    );
    expect(state).toMatchObject({ mode: TIMED, at: TABLE, ms: 62000, answers: { [TABLE]: { values: { キ: '5' } } } });
});

test('timed: another lesson of the course starts from the choice again', () => {
    expect(run(...timed, addPracticeTime(1000), openChallenge('full-practice-l2-blank'))).toMatchObject({
        lessonId: 'full-practice-l2',
        mode: CHOOSE,
        ms: 0,
    });
});

test('timed from the second question starts when the first one opens, and not if it is cancelled', () => {
    const asked = [openChallenge(BLANK), choosePractice(TIMED)];
    expect(run(...asked)).toMatchObject({ mode: CHOOSE, starting: { mode: TIMED, at: TABLE } });
    expect(run(...asked, openChallenge(TABLE))).toMatchObject({ mode: TIMED, at: TABLE, starting: null });
    clearPracticeRecords('');
    expect(run(...asked, cancelStartChallenge(), openChallenge(TABLE))).toMatchObject({ mode: CHOOSE });
});

test('with the answers: goes on to the next questions, and the first question asks again with empty fields', () => {
    const open = [openChallenge(BLANK), choosePractice(OPEN), answerPractice(setAnswer(BLANK, 'ク', 'x'))];
    expect(run(...open, openChallenge(EXTEND))).toMatchObject({ mode: OPEN, at: EXTEND });
    expect(run(...open, openChallenge(TABLE))).toMatchObject({ mode: CHOOSE, at: TABLE, answers: {} });
});

test('the time goes on only while it is measured', () => {
    expect(run(openChallenge(TABLE), addPracticeTime(1000)).ms).toBe(0);
    expect(run(openChallenge(TABLE), choosePractice(OPEN), addPracticeTime(1000)).ms).toBe(0);
});

test('the result stays with the answers, also when a question of the lesson is opened', () => {
    const state = run(...finished, answerPractice(setAnswer(TABLE, 'キ', '6')), addPracticeTime(1000));
    expect(state).toMatchObject({ mode: RESULT, ms: 61000, result, isKept: true });
    expect(state.scores['full-practice-l1'].total).toBe(1);
    expect(state.answers[TABLE].values).toEqual({ キ: '5' });
    expect(reducer(state, openChallenge(BLANK))).toMatchObject({ mode: RESULT, result });
});

test('solving again goes back to the choice, and only the score stays', () => {
    const state = run(...finished, choosePractice(CHOOSE));
    expect(state).toMatchObject({ mode: RESULT, starting: { mode: CHOOSE, at: TABLE } });
    expect(reducer(state, openChallenge(TABLE))).toMatchObject({ mode: CHOOSE, answers: {}, result: null });
    expect(reopen(openChallenge(TABLE))).toMatchObject({ mode: CHOOSE });
});

test('a question is looked at again from the answers of the time, every time', () => {
    const review = [choosePractice(REVIEW, { challengeId: TABLE }), openChallenge(TABLE)];
    const change = answerPractice(setAnswer(TABLE, 'キ', '9'));
    const state = run(...finished, ...review, change);
    expect(state).toMatchObject({ mode: REVIEW, at: TABLE, result });
    expect(state.review[TABLE].values).toEqual({ キ: '9' });
    expect(state.answers[TABLE].values).toEqual({ キ: '5' });
    const back = [choosePractice(RESULT), openChallenge(EXTEND)].reduce(reducer, state);
    expect(back).toMatchObject({ mode: RESULT, at: EXTEND, review: null, result });
    expect(review.reduce(reducer, back).review[TABLE].values).toEqual({ キ: '5' });
    // いま開いている問は、すぐに始まる
    expect(run(...finished, choosePractice(REVIEW, { challengeId: EXTEND }))).toMatchObject({ mode: REVIEW });
});

test('opened again: the same question, answers and time; the empty fields are told again', () => {
    run(...timed, written, addPracticeTime(61000), openChallenge(BLANK), markPracticeTold());
    expect(reopen(openChallenge(BLANK))).toMatchObject({
        mode: TIMED,
        at: BLANK,
        ms: 61000,
        told: false,
        answers: { [TABLE]: { values: { キ: '5' } } },
    });
});

test('opened again from the result or from looking at a question again: the result', () => {
    const review = [choosePractice(REVIEW, { challengeId: EXTEND }), answerPractice(setAnswer(EXTEND, 'サ', 'x'))];
    run(...finished, ...review);
    const state = reopen(openChallenge(EXTEND));
    expect(state).toMatchObject({ mode: RESULT, result, isKept: true });
    expect(state.answers[EXTEND]).toBeUndefined();
});

test('with the answers, nothing is kept', () => {
    run(openChallenge(BLANK), choosePractice(OPEN), answerPractice(setAnswer(BLANK, 'ク', 'x')));
    expect(window.localStorage).toHaveLength(0);
    expect(reopen(openChallenge(BLANK))).toMatchObject({ mode: CHOOSE });
});

test('another project ends the lesson and keeps the attempt; quitting forgets it', () => {
    expect(run(...timed, addPracticeTime(1000), closeLesson())).toBeNull();
    expect(keptAttempt()).toMatchObject({ isOpen: false });
    expect(reopen(openChallenge(TABLE))).toMatchObject({ mode: TIMED, ms: 1000 });
    expect(run(openChallenge(TABLE), closeLesson({ quitsPractice: true }))).toBeNull();
    expect(reopen(openChallenge(TABLE))).toMatchObject({ mode: CHOOSE });
});

test.each(['trace-table-l1-table', 'full-practice-l2-table'])(
    'starting %s forgets the attempt and the result, and keeps the score',
    (other) => {
        run(...timed, openChallenge(other));
        expect(reopen(openChallenge(TABLE))).toMatchObject({ mode: CHOOSE });
        run(...finished, openChallenge(other));
        expect(reopen(openChallenge(TABLE))).toMatchObject({ mode: CHOOSE });
        expect(run(...finished).scores['full-practice-l1'].total).toBe(1);
    },
);

test('ending the lesson forgets the result', () => {
    run(...finished, closeLesson());
    expect(reopen(openChallenge(TABLE))).toMatchObject({ mode: CHOOSE });
});

test('another lesson opened after the page was opened again does not come back to the attempt by itself', () => {
    run(...timed);
    run(openChallenge('trace-table-l1-table'));
    expect(keptAttempt()).toMatchObject({ isOpen: false });
});

test('clearing the records of another person asks again and forgets everything, in any state', () => {
    expect(run(...timed, addPracticeTime(1000), clearProgress())).toMatchObject({ mode: CHOOSE, at: TABLE, ms: 0 });
    run(...finished, closeLesson());
    run(clearProgress());
    const { scores } = JSON.parse(window.localStorage.getItem('smalruby:lessonPractice'));
    expect(scores).toEqual({});
});
