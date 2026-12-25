import { DISPLAY_MODE_DESKTOP, DISPLAY_MODE_MOBILE } from './settings/display-mode/index.js';
import useDisplayMode from './use-display-mode.js';
import useIsNarrowScreen from './use-is-narrow-screen.js';

/**
 * スマホ用の画面 (<MobileGui>) を使うか。
 *
 * ユーザーが表示モードを明示指定している場合 (Issue #865) はそれを優先する:
 * `desktop` は常に PC 用、`mobile` は常にスマホ用、`auto` は viewport 判定。
 * @returns {boolean} スマホ用の画面なら true
 */
const useIsMobileGui = () => {
    const isNarrow = useIsNarrowScreen();
    const displayMode = useDisplayMode();
    if (displayMode === DISPLAY_MODE_DESKTOP) return false;
    if (displayMode === DISPLAY_MODE_MOBILE) return true;
    return isNarrow;
};

export default useIsMobileGui;
