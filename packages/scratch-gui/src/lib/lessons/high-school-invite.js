// 「できた！」の画面で、中学生向けのコースが全部できたときに、高校の「情報」に続きがあることを知らせる 1 行を出すか。
// 見せるのは components/lesson-completed-toast/、出すかを決めて渡すのは containers/lesson-goal-watcher.jsx。
import { isJapaneseLocale } from '../locale-utils';
import { ELEMENTARY_LAST_GRADE, JUNIOR_HIGH_LAST_GRADE } from './courses';
import { COMPLETED_ACTIONS } from './lesson-progress';

/** 「見てみる」で見せる高校のコース（「表で追う」）。 */
export const HIGH_SCHOOL_COURSE_ID = 'trace-table';

/**
 * 対象の学年に中学生（7〜9 年）を含むコースか。
 * @param {object} course - コース。
 * @returns {boolean} 含むなら true（対象の無いコースは false）。
 */
export const isJuniorHighCourse = (course) => {
    if (!course.audience) return false;
    const [from, to] = course.audience.grades;
    return from <= JUNIOR_HIGH_LAST_GRADE && to > ELEMENTARY_LAST_GRADE;
};

/**
 * 高校の「情報」の行を出すか。
 * @param {object} params - いまの「できた！」。
 * @param {string} params.action - 場面（lesson-progress.js の COMPLETED_ACTIONS）。
 * @param {object} params.course - できたチャレンジのコース。
 * @param {boolean} params.courseCompleted - コースが全部できたか。
 * @param {boolean} params.inAssignment - クラスの課題に取り組んでいるか。
 * @param {string} params.locale - 表示の言葉（高校のコースは日本語タブを使うので、日本語の表示だけで出す）。
 * @returns {boolean} 出すなら true。
 */
export const showHighSchoolInvite = ({ action, course, courseCompleted, inAssignment, locale }) =>
    action === COMPLETED_ACTIONS.LIBRARY &&
    courseCompleted &&
    !inAssignment &&
    isJapaneseLocale(locale) &&
    isJuniorHighCourse(course);
