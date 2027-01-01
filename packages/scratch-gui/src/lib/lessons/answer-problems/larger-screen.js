// === Smalruby: This file is Smalruby-specific (answer problems: phones are too small) ===
// 答えを書く問題は、プログラムと答えの欄を並べて出すので、スマホの大きさでは解けない。始める前に止めて、お知らせを出す
// （containers/lesson-mode.jsx）。表示モードで「PC」を選んだスマホも、画面が足りないので止める。
import useIsMobileGui, { isMobileGuiNow } from '../../use-is-mobile-gui';
import useIsNarrowScreen, { NARROW_SCREEN_QUERY } from '../../use-is-narrow-screen';

// 始めようとしたとき
export const LARGER_SCREEN_ALERT_ID = 'lessonNeedsLargerScreen';
// 途中で小さくなったとき
export const SCREEN_SHRUNK_ALERT_ID = 'lessonScreenShrunk';

/** @returns {boolean} いまの画面では、答えを書く問題を解けないか（スマホの画面か、スマホの大きさ）。 */
export const isTooSmallForAnswers = () =>
    isMobileGuiNow() ||
    (typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia(NARROW_SCREEN_QUERY).matches);

/** @returns {boolean} `isTooSmallForAnswers` と同じ。画面の大きさや表示モードが変わると、描き直す。 */
export const useIsTooSmallForAnswers = () => {
    const isMobileGui = useIsMobileGui();
    const isNarrow = useIsNarrowScreen();
    return isMobileGui || isNarrow;
};
