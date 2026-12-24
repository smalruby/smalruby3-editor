// === Smalruby: This file is Smalruby-specific (lesson / tutorial setup helper) ===
// レッスンのチャレンジを始めるときの準備（タブ・Ruby のモード・拡張機能・Ruby の版）。
// もとはチュートリアルの deck のために作ったが、チュートリアルを上流に戻したあともレッスンが使うので
// lib/lessons/ に置く（#1935）。チュートリアルの一覧（tips-library.jsx）は上流に戻すまでの間だけ使う。
import { setDnclMode } from '../../reducers/dncl-mode';
import {
    activateTab,
    BLOCKS_TAB_INDEX,
    COSTUMES_TAB_INDEX,
    JAPANESE_TAB_INDEX,
    RUBY_TAB_INDEX,
    SOUNDS_TAB_INDEX,
} from '../../reducers/editor-tab';
import { setRubyVersion } from '../../reducers/settings';
import { markJapaneseUsable } from '../japanese-tab-lock.js';
import { loadKoshienMockConfig, saveKoshienMockConfig } from '../koshien-mock-config';
import { VERSION_1, VERSION_2 } from '../settings/ruby-version';
import { persistRubyVersion } from '../settings/ruby-version/persistence';

const FURIGANA_ENABLED_KEY = 'smalruby:furiganaEnabled';
// setup がふりがなの設定を変えたことを、もう出ているルビータブに知らせるイベント（detail は `{enabled}`）。
// ルビータブはずっと出たままで、localStorage を読むのは作られたときだけなので、書くだけでは変わらない（#3288）
export const FURIGANA_SETTING_EVENT = 'smalruby:furiganaSetting';

const TAB_INDEX_MAP = {
    code: BLOCKS_TAB_INDEX,
    blocks: BLOCKS_TAB_INDEX,
    costumes: COSTUMES_TAB_INDEX,
    sounds: SOUNDS_TAB_INDEX,
    ruby: RUBY_TAB_INDEX,
    japanese: JAPANESE_TAB_INDEX,
};

const VALID_RUBY_MODES = new Set(['ruby', 'furigana', 'dncl']);

// 甲子園の拡張機能の id（scratch-vm の extension-support/smalruby-extensions.js）
const KOSHIEN_EXTENSION_ID = 'koshien';

/**
 * setup.rubyVersion may be given as a number (1 | 2) per the design doc, or
 * as the string form ('1' | '2') used internally by the settings reducer.
 * Normalize to the internal string form, or null if unsupported.
 * @param {*} value - setup.rubyVersion.
 * @returns {?string} '1' | '2', or null.
 */
export const normalizeRubyVersion = (value) => {
    const asString = String(value);
    return asString === VERSION_1 || asString === VERSION_2 ? asString : null;
};

/**
 * setup を当てる: タブを切りかえ、Ruby のモードを決め、拡張機能を読みこみ、Ruby の版を決める。
 * どれも冪等で、もうその状態なら何もしない。
 *
 * setup の形（レッスンは `lib/lessons/challenge-setup.js` の setupForChallenge が作る）:
 *
 *     {
 *         tab: 'japanese',                   // 'code' | 'costumes' | 'sounds' | 'ruby' | 'japanese'
 *         rubyMode: 'dncl',                  // 'ruby' | 'furigana' | 'dncl'
 *         extensions: ['pen', 'microbitMore'],
 *         rubyVersion: 2,                    // 1 | 2（省くといまのまま）
 *         koshien: {mapId: 'meadow', side: 1, rival: 'goal', turnInterval: 1},
 *                                            // 甲子園の練習設定（書いた項目だけ変える。拡張機能も読みこむ）
 *     }
 *
 * 拡張機能は読みこみを待つので、このあと出す画面からはどれも使える。読みこめなくても
 * 止めずに console に残す（子どもは自分で拡張機能を足せる）。
 * @param {object} setup - setup（undefined でもよい）。
 * @param {Function} dispatch - Redux の dispatch。
 * @param {object} vm - VM（state.scratchGui.vm）。
 * @returns {Promise<void>} 当て終わったら resolve する
 */
export const applySetup = async (setup, dispatch, vm) => {
    if (!setup || typeof setup !== 'object') return;

    // A lesson that writes in Japanese keeps the Japanese tab usable (lib/japanese-tab-lock.js)
    if (setup.tab === 'japanese' || setup.rubyMode === 'dncl') markJapaneseUsable();

    // 1. Tab. Japanese is written in the Japanese tab (docs/dncl/design.md 1 章): a setup made
    // before the tab was split (`tab: 'ruby', rubyMode: 'dncl'`) opens the Japanese tab.
    if (setup.tab && Object.prototype.hasOwnProperty.call(TAB_INDEX_MAP, setup.tab)) {
        const tab = setup.tab === 'ruby' && setup.rubyMode === 'dncl' ? 'japanese' : setup.tab;
        dispatch(activateTab(TAB_INDEX_MAP[tab]));
    }

    // 2. Ruby mode. The furigana flag is stored in localStorage (it stays after the challenge, like the
    // switch on the Ruby toolbar) and read by ruby-tab.jsx on mount. The Ruby tab is mounted all the
    // time, so the event tells the one already there to follow it.
    if (setup.rubyMode && VALID_RUBY_MODES.has(setup.rubyMode)) {
        const mode = setup.rubyMode;
        dispatch(setDnclMode(mode === 'dncl'));
        // Furigana is a setting of the Ruby tab only: writing in Japanese leaves it as it is.
        if (mode !== 'dncl' && typeof window !== 'undefined') {
            const enabled = mode === 'furigana';
            if (window.localStorage) window.localStorage.setItem(FURIGANA_ENABLED_KEY, enabled ? 'true' : 'false');
            window.dispatchEvent(new CustomEvent(FURIGANA_SETTING_EVENT, { detail: { enabled } }));
        }
    }

    // 3. Koshien practice game settings. Saved where the settings modal keeps them
    // (localStorage), and the koshien extension reads them when the AI connects, so
    // the challenge's practice map / rival / turn interval apply from the next game on.
    // Items the setup leaves out keep the current settings.
    const koshien = setup.koshien && typeof setup.koshien === 'object' ? setup.koshien : null;
    if (koshien) {
        // undefined の項目は「書いていない」と同じに扱う（いまの設定を既定値で上書きしない）
        const given = Object.fromEntries(Object.entries(koshien).filter(([, value]) => typeof value !== 'undefined'));
        saveKoshienMockConfig({ ...loadKoshienMockConfig(), ...given });
    }

    // 4. Extensions (await sequentially so any UI shown afterwards sees them
    // all loaded). A koshien setup also loads the koshien extension.
    const extensions = Array.isArray(setup.extensions) ? [...setup.extensions] : [];
    if (koshien && !extensions.includes(KOSHIEN_EXTENSION_ID)) extensions.push(KOSHIEN_EXTENSION_ID);
    if (extensions.length > 0 && vm) {
        for (const extId of extensions) {
            try {
                if (
                    typeof vm.extensionManager?.isExtensionLoaded === 'function' &&
                    vm.extensionManager.isExtensionLoaded(extId)
                ) {
                    continue;
                }
                if (typeof vm.extensionManager?.loadExtensionURL === 'function') {
                    await vm.extensionManager.loadExtensionURL(extId);
                }
            } catch (err) {
                // Graceful degradation — log but don't abort. The tutorial
                // opens and the user can manually load the extension.
                // eslint-disable-next-line no-console
                console.warn(`[apply-setup] Failed to load extension '${extId}':`, err);
            }
        }
    }

    // 5. Ruby version (optional). Mirrors how the settings menu / URL loader
    // switch versions: dispatch the reducer action and persist the choice so
    // it survives a remount. Unsupported values are ignored.
    const rubyVersion = normalizeRubyVersion(setup.rubyVersion);
    if (rubyVersion) {
        dispatch(setRubyVersion(rubyVersion));
        persistRubyVersion(rubyVersion);
    }
};
