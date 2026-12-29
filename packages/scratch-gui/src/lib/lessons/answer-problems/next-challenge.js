// === Smalruby: This file is Smalruby-specific (answer problems: where the next button goes) ===
import { COURSES, courseLessons, findChallenge } from '../courses';

/**
 * 答えを書く問題の［次のチャレンジ］の行き先。レッスン表を開かずに、続きをそのまま始める。
 * @param {string} challengeId - いまのチャレンジ。
 * @param {?{challengeIds: Array<string>}} [assignment] - 課題から開いたときの課題（課題のチャレンジだけを順に進む）。
 * @param {Array} [courses] - 探すコース（テスト用）。
 * @returns {?{challengeId: string, isNewLesson: boolean}} 行き先。続きが無ければ null（レッスン表を開く）。
 */
export const nextAnswerChallenge = (challengeId, assignment = null, courses = COURSES) => {
    const found = findChallenge(challengeId, courses);
    if (!found) return null;
    const ids = assignment
        ? assignment.challengeIds
        : courseLessons(found.course).flatMap((lesson) => lesson.challenges.map(({ id }) => id));
    const index = ids.indexOf(challengeId);
    const nextId = index < 0 ? null : ids.slice(index + 1).find((id) => findChallenge(id, courses));
    if (!nextId) return null;
    return { challengeId: nextId, isNewLesson: findChallenge(nextId, courses).lesson.id !== found.lesson.id };
};
