// 書いた答えの記録（ページを開いているあいだだけ）。
import answerProblemReducer, {
    answerProblemInitialState,
    clearAnswers,
    markAnswered,
    setAnswer,
    setAnswers,
} from '../../../src/reducers/answer-problem';
import { clearProgress, closeLesson } from '../../../src/reducers/lesson-mode';

const run = (...actions) => actions.reduce(answerProblemReducer, answerProblemInitialState);

test('keeps the answers of each challenge, also after the lesson is closed', () => {
    const state = run(
        setAnswer('a', '0-1', '3'),
        setAnswer('a', '1-1', '5'),
        setAnswer('b', '0', '9'),
        closeLesson(),
    );
    expect(state.a.values).toEqual({ '0-1': '3', '1-1': '5' });
    expect(state.b.values).toEqual({ 0: '9' });
});

test('answering once is remembered, also when the fields are cleared to try again', () => {
    const state = run(setAnswers('a', { 0: '1' }), markAnswered('a'), clearAnswers('a'));
    expect(state.a).toEqual({ values: {}, answered: true });
});

test('clearing the lesson records also clears the answers (the next person on a shared computer)', () => {
    expect(run(setAnswer('a', '0', '3'), clearProgress())).toEqual({});
});
