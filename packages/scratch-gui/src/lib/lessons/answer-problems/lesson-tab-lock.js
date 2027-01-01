// === Smalruby: This file is Smalruby-specific (answer problems: the tabs which cannot be used) ===
// 答えを書く問題のあいだ、人が使えないタブを押したとき（クリック・キー操作・スマホのタブ）は、移らずにお知らせを出す。
// 使えるタブは、問題のデータに書く（./lesson-limits.js）。
import { showAlertWithTimeout } from '../../../reducers/alerts';
import { activateTab } from '../../../reducers/editor-tab';
import { isTabAllowed } from './lesson-limits';
import { getLessonProgram } from './lesson-program';

export const LESSON_TAB_LOCKED_ALERT_ID = 'lessonTabLocked';

/**
 * 移れないタブなら、お知らせを出す。
 * @param {function(object): void} dispatch - Redux の dispatch。
 * @param {number} tabIndex - 押したタブ。
 * @returns {boolean} 移れないなら true。
 */
export const stopTabInLesson = (dispatch, tabIndex) => {
    const lesson = getLessonProgram();
    if (lesson === null || isTabAllowed(lesson.limits, tabIndex)) return false;
    showAlertWithTimeout(dispatch, LESSON_TAB_LOCKED_ALERT_ID);
    return true;
};

/**
 * タブを切りかえる。答えを書く問題のあいだに使えないタブなら、切りかえずにお知らせを出す。
 * @param {function(object): void} dispatch - Redux の dispatch。
 * @param {number} tabIndex - 押したタブ。
 */
export const activateTabUnlessInLesson = (dispatch, tabIndex) => {
    if (!stopTabInLesson(dispatch, tabIndex)) dispatch(activateTab(tabIndex));
};
