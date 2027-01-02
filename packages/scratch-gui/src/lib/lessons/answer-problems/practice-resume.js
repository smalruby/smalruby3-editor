// === Smalruby: This file is Smalruby-specific (answer problems: go on with the practice when the page is opened) ===
// 通し練習の、計っている途中か結果が残っているとき、ページを開いたら自分で開くか（containers/lesson-url-opener.jsx）。
import { resolveLessonUrl } from '../lesson-url';
import { isTooSmallForAnswers } from './larger-screen';
import { keptAttempt } from './practice-store';

/** @returns {boolean} ページを読み直した・ブラウザの「戻る」「進む」で開いたか（URL を新しく開いたのではない）。 */
export const isPageReloaded = () => {
    if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return false;
    const [entry] = performance.getEntriesByType('navigation');
    return Boolean(entry) && ['reload', 'back_forward'].includes(entry.type);
};

/**
 * 自分で開く問題。
 * @param {object} url - 開いた URL に書いてあるもの。
 * @param {?string} url.classcode - クラスに入る `?classcode=`。
 * @param {?string} url.lessonParam - `?lesson=`。
 * @returns {?string} 問題（チャレンジ id）。開かないなら null。
 */
export const practiceToResume = ({ classcode, lessonParam }) => {
    const kept = keptAttempt();
    if (!kept || isTooSmallForAnswers()) return null;
    if (kept.isOpen && isPageReloaded()) return kept.at;
    // 新しく開いた URL が、ほかのものを指していれば、そちらを開く（途中は残る）
    if (lessonParam) {
        const { challenge, lesson } = resolveLessonUrl(lessonParam);
        return challenge && lesson.id === kept.lessonId ? kept.at : null;
    }
    const { hash, search } = window.location;
    const isPointed = classcode || hash.length > 1 || new URLSearchParams(search).has('tutorial');
    return kept.isOpen && !isPointed ? kept.at : null;
};
