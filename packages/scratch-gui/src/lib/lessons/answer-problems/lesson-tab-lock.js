// === Smalruby: This file is Smalruby-specific (answer problems: only the Japanese tab can be used) ===
// 答えを書く問題のあいだ、人がほかのタブを押したとき（クリック・キー操作・スマホのタブ）は、移らずにお知らせを出す。
import { showAlertWithTimeout } from '../../../reducers/alerts';
import { JAPANESE_TAB_INDEX, activateTab } from '../../../reducers/editor-tab';
import { getLessonProgram } from './lesson-program';

export const LESSON_TAB_LOCKED_ALERT_ID = 'lessonTabLocked';

/**
 * 移れないタブなら、お知らせを出す。
 * @param {function(object): void} dispatch - Redux の dispatch。
 * @param {number} tabIndex - 押したタブ。
 * @returns {boolean} 移れないなら true。
 */
export const stopTabInLesson = (dispatch, tabIndex) => {
    if (tabIndex === JAPANESE_TAB_INDEX || getLessonProgram() === null) return false;
    showAlertWithTimeout(dispatch, LESSON_TAB_LOCKED_ALERT_ID);
    return true;
};

/**
 * タブを切りかえる。答えを書く問題のあいだは切りかえず、お知らせを出す。
 * @param {function(object): void} dispatch - Redux の dispatch。
 * @param {number} tabIndex - 押したタブ。
 */
export const activateTabUnlessInLesson = (dispatch, tabIndex) => {
    if (!stopTabInLesson(dispatch, tabIndex)) dispatch(activateTab(tabIndex));
};
