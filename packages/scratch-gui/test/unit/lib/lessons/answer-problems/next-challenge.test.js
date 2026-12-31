// 答えを書く問題の［次のチャレンジ］の行き先。
import { nextAnswerChallenge } from '../../../../../src/lib/lessons/answer-problems/next-challenge';

const c = (id) => ({ id });
const COURSES = [
    {
        id: 'c',
        lessons: [
            { id: 'l1', challenges: [c('a'), c('b')] },
            { id: 'l2', challenges: [c('d')] },
        ],
        warmupLessons: [],
    },
    { id: 'other', lessons: [{ id: 'o1', challenges: [c('z')] }], warmupLessons: [] },
];
const next = (id, assignment) => nextAnswerChallenge(id, assignment, COURSES);

test('the next one of the lesson, then the next lesson, then the lessons library', () => {
    expect(next('a')).toEqual({ challengeId: 'b', isNewLesson: false });
    expect(next('b')).toEqual({ challengeId: 'd', isNewLesson: true });
    expect(next('d')).toBeNull();
    expect(next('unknown')).toBeNull();
});

test('from an assignment, only the challenges of the assignment', () => {
    expect(next('a', { challengeIds: ['a', 'd'] })).toEqual({ challengeId: 'd', isNewLesson: true });
    expect(next('a', { challengeIds: ['a'] })).toBeNull();
    expect(next('b', { challengeIds: ['a', 'gone'] })).toBeNull();
});
