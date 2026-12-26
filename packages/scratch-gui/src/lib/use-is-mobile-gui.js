import { DISPLAY_MODE_DESKTOP, DISPLAY_MODE_MOBILE } from './settings/display-mode/index.js';
import useDisplayMode from './use-display-mode.js';
import useIsNarrowScreen from './use-is-narrow-screen.js';

/**
 * いまスマホの画面（<MobileGui>）を出しているかを返す hook。
 * 表示モードを明示していればそれに従い（`desktop` は PC・`mobile` はスマホ）、`auto` は viewport で決める（Issue #865）。
 * ResponsiveGui の出し分けと、画面に合わせて文を変える知らせ（#4387）が同じ判断を使う。
 * @returns {boolean} スマホの画面なら true
 */
const useIsMobileGui = () => {
    const isNarrow = useIsNarrowScreen();
    const displayMode = useDisplayMode();
    if (displayMode === DISPLAY_MODE_DESKTOP) return false;
    if (displayMode === DISPLAY_MODE_MOBILE) return true;
    return isNarrow;
};

export default useIsMobileGui;
