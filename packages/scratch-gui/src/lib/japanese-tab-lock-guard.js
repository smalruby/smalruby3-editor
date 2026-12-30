/**
 * 日本語のタブを押したときの関門（lib/japanese-tab-lock.js の判定を使う）。
 *
 * 人が日本語のタブを押したとき（PC のタブ・キー操作・スマホのタブ）だけを止める。URL とレッスンは止めない
 * （どちらも使える時刻を書く）。日本語のタブのあいだにもう一度押したときは止めない。
 */
import { closeAlertsWithId, showAlertWithTimeout } from '../reducers/alerts';
import { activateTab, JAPANESE_TAB_INDEX } from '../reducers/editor-tab';
import { isJapaneseTabLockedNow, markJapaneseUsable } from './japanese-tab-lock.js';
import { stopTabInLesson } from './lessons/answer-problems/lesson-tab-lock.js';

const JAPANESE_TAB_LOCKED_ALERT_ID = 'japaneseTabLocked';

/**
 * タブを切りかえる。日本語のタブが押せないあいだは切りかえず、お知らせを出す。
 * @param {function(object): void} dispatch - Redux の dispatch。
 * @param {number} tabIndex - 切りかえる先のタブ。
 * @param {number} [currentTabIndex] - いまのタブ。
 * @param {number} [now] - 時刻（ミリ秒・テスト用）。
 * @returns {boolean} 切りかえたら true。
 */
const activateTabUnlessJapaneseLocked = (dispatch, tabIndex, currentTabIndex, now = Date.now()) => {
    if (stopTabInLesson(dispatch, tabIndex)) return false;
    if (tabIndex === JAPANESE_TAB_INDEX && currentTabIndex !== JAPANESE_TAB_INDEX && isJapaneseTabLockedNow(now)) {
        showAlertWithTimeout(dispatch, JAPANESE_TAB_LOCKED_ALERT_ID);
        return false;
    }
    dispatch(activateTab(tabIndex));
    return true;
};

/**
 * お知らせの「それでも使う」: 使える時刻を書いて、日本語のタブへ移る。
 * @param {function(object): void} dispatch - Redux の dispatch。
 * @param {number} [now] - 時刻（ミリ秒・テスト用）。
 */
const switchToJapaneseAnyway = (dispatch, now = Date.now()) => {
    markJapaneseUsable(now);
    dispatch(closeAlertsWithId(JAPANESE_TAB_LOCKED_ALERT_ID));
    dispatch(activateTab(JAPANESE_TAB_INDEX));
};

export { JAPANESE_TAB_LOCKED_ALERT_ID, activateTabUnlessJapaneseLocked, switchToJapaneseAnyway };
