// 通し練習の途中の状態。レッスンを開く・閉じる action も見る。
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

const { CHOOSE, TIMED, OPEN, RESULT } = PRACTICE_MODES;
const TABLE = 'full-practice-l1-table';
const BLANK = 'full-practice-l1-blank';
const EXTEND = 'full-practice-l1-extend';
const run = (...actions) => actions.reduce(reducer, undefined);
const timed = [openChallenge(TABLE), choosePractice(TIMED)];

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
    expect(run(...asked)).toMatchObject({ mode: CHOOSE, isStartingTimed: true });
    expect(run(...asked, openChallenge(TABLE))).toMatchObject({ mode: TIMED, at: TABLE, isStartingTimed: false });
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

test('the result stays with the answers and can be saved as it is; opening a question asks again', () => {
    const result = { total: 1, max: 25, parts: [] };
    const state = run(
        ...timed,
        markPracticeTold(),
        answerPractice(setAnswer(TABLE, 'キ', '5')),
        finishPractice(result),
        answerPractice(setAnswer(TABLE, 'キ', '6')),
        addPracticeTime(1000),
    );
    expect(state).toMatchObject({ mode: RESULT, ms: 0, told: true, result });
    expect(state.answers[TABLE].values).toEqual({ キ: '5' });
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    expect(reducer(state, openChallenge(TABLE))).toMatchObject({
        mode: CHOOSE,
        answers: {},
        result: null,
        told: false,
    });
});

test('ending the lesson forgets it, and clearing the records of another person asks again', () => {
    expect(run(...timed, closeLesson())).toBeNull();
    expect(run(...timed, addPracticeTime(1000), clearProgress())).toMatchObject({ mode: CHOOSE, at: TABLE, ms: 0 });
});
