// === Smalruby: This file is Smalruby-specific (reset the look of the editor to the first screen) ===
//
// 「表示の設定をリセット」: 教科書の画面と違って困った人が、ひとつの操作で最初の画面に戻せるようにする。
// 作品・クラスの記録・ログインは消さない。表示の設定だけを戻す（docs/design-system/textbook-layout.md）。
// バックパックに中身があるあいだは戻さない（戻すと便利な機能が切になり、中身が見えなくなるため）。
// そのあいだ、設定のメニューとドロワーの項目は押せない形になるので、お知らせは出さない。
import { selectLocale } from '../reducers/locales.js';
import { showPalette } from '../reducers/palette-visibility.js';
import { updateRubyFontSize } from '../reducers/ruby-code.js';
import { setColorMode, setTheme, setRubyVersion } from '../reducers/settings.js';
import { setStageSize } from '../reducers/stage-size.js';
import { persistHandyFeatures, setHandyFeatures } from '../reducers/textbook-layout.js';
import { readBackpackHasContents } from './backpack-local-storage.js';
import { STAGE_DISPLAY_SIZES } from './layout-constants.js';
import { DEFAULT_MODE } from './settings/color-mode/index.js';
import { persistColorMode } from './settings/color-mode/persistence.js';
import { persistDisplayMode } from './settings/display-mode/persistence.js';
import { persistRubyVersion } from './settings/ruby-version/persistence.js';
import { DEFAULT_THEME } from './settings/theme/index.js';
import { persistTheme } from './settings/theme/persistence.js';

/** The first Ruby version, the one the textbook uses. */
const DEFAULT_RUBY_VERSION = '2';
/** The first size of the letters in the Ruby tab. */
const DEFAULT_RUBY_FONT_SIZE = 16;

/**
 * Keys of localStorage that only change how the editor looks. They are
 * removed so the next load starts from the first screen too.
 * The handy features are not removed but kept as off (the look is put back
 * only while the backpack is empty).
 */
const DISPLAY_STORAGE_KEYS = ['smalruby:rubyFontSize', 'smalruby:commandListOpen'];

/**
 * Put the look of the editor back to the first screen. While the backpack has
 * something in it, keep the look (the items that call this cannot be pressed then).
 * @param {Function} dispatch - The redux dispatch.
 * @param {string} locale - The language to show, from the browser (detectLocale).
 * @returns {boolean} true when the look was put back.
 */
const resetDisplay = (dispatch, locale) => {
    if (readBackpackHasContents()) return false;
    try {
        persistColorMode(DEFAULT_MODE);
        persistTheme(DEFAULT_THEME);
        persistRubyVersion(DEFAULT_RUBY_VERSION);
        persistDisplayMode('auto');
        if (typeof window !== 'undefined' && window.localStorage) {
            DISPLAY_STORAGE_KEYS.forEach((key) => window.localStorage.removeItem(key));
        }
        persistHandyFeatures(false);
    } catch (_e) {
        // A browser that keeps nothing still gets the first screen now.
    }
    dispatch(setColorMode(DEFAULT_MODE));
    dispatch(setTheme(DEFAULT_THEME));
    dispatch(setRubyVersion(DEFAULT_RUBY_VERSION));
    dispatch(updateRubyFontSize(DEFAULT_RUBY_FONT_SIZE));
    dispatch(setStageSize(STAGE_DISPLAY_SIZES.middle));
    dispatch(setHandyFeatures(false));
    dispatch(showPalette());
    if (locale) dispatch(selectLocale(locale));
    return true;
};

export { resetDisplay, DISPLAY_STORAGE_KEYS };
