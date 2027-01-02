// === Smalruby: This file is Smalruby-specific (answer problems: no saving while the time is measured) ===
// 通し練習で時間を計っているあいだは、作品の保存と提出を止める。答えを書く問題の作品には、選んでいない空欄に正しい答えが
// 入る（./lesson-program.js の finalSource）ので、保存した作品を開くと答えが分かるため。不具合の報告は止めない。
// 止めるのは containers/lesson-mode.jsx。保存・提出の道は、始める前にここを見る（道の一覧は docs/lessons/answer-problems.md）。
import { showAlertWithTimeout } from '../../../reducers/alerts';

export const LESSON_SAVE_STOPPED_ALERT_ID = 'lessonSaveStopped';

let isStopped = false;
const resumedListeners = new Set();

/** @param {boolean} next - 保存と提出を止めるか。 */
export const setSaveStopped = (next) => {
    const isResumed = isStopped && !next;
    isStopped = next;
    if (isResumed) resumedListeners.forEach((listener) => listener());
};

/**
 * 止めるのが終わったときに呼ぶ（見送った自動の保存を、また待ち始めるため）。
 * @param {function(): void} listener - 呼ぶもの。
 * @returns {function(): void} やめる関数。
 */
export const onSaveResumed = (listener) => {
    resumedListeners.add(listener);
    return () => resumedListeners.delete(listener);
};

/** @returns {boolean} 止めているか。自動の保存は、これを見て黙って見送る。 */
export const isSaveStopped = () => isStopped;

/**
 * 人が保存・提出をしようとしたとき、止めていれば、わけを知らせる。
 * @param {function(object): void} dispatch - Redux の dispatch。
 * @returns {boolean} 止めているなら true（保存・提出をしない）。
 */
export const stopSaveInLesson = (dispatch) => {
    if (isStopped) showAlertWithTimeout(dispatch, LESSON_SAVE_STOPPED_ALERT_ID);
    return isStopped;
};
